 <script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('cashr');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=1400,height=800,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>


<link href="stylesheet.css" rel="stylesheet" type="text/css">

               
                    <?php 
					/*****Table shows only when update button would be clicked ******/
						include('../connection.php');
						@session_start();
					 $name=$_REQUEST['secusto'];
					 $ano=$_REQUEST['awbno'];
					 $from=$_REQUEST['fromdat'];
					 $fr = explode("-", $from);
					$fromd=$fr['2'].'-'.$fr['1'].'-'.$fr['0'];
					 $toda=$_REQUEST['todat'];
					 $tod = explode("-", $toda);
					$todate=$tod['2'].'-'.$tod['1'].'-'.$tod['0'];
					
					
					
				//$search = "select sh.*,cu.*,pay.* from t_ship_details AS sh LEFT JOIN t_cust_details AS cu ON cu.f_cust_id = sh.f_company LEFT JOIN t_payment AS pay ON pay.f_awbno=s.f_awb_no  where 1";
				
				$search ="select sh.* from t_ship_details as sh  ";
				   // $search = "select * from t_payment where 1";
				    if($ano!='')
					{
				    $search=$search."where sh.f_awb_no='$ano'";
					}
					
					elseif($fromd!='--' && $todate=='--' && $name!='')
					{
					$search=$search."where sh.f_booking_date>='$fromd' and sh.f_company=(select cu.f_cust_id from t_cust_details as cu where cu.f_cust_id='$name' ) ";
					}
					
					elseif($fromd=='--' && $todate!='--' && $name!='')
					{
					$search=$search."where sh.f_booking_date<='$todate' and sh.f_company=(select cu.f_cust_id from t_cust_details as cu where cu.f_cust_id='$name' ) ";
					}
					
					elseif($fromd!='--' && $todate!='--' && $name!='')
					{
					echo $search=$search."where sh.f_booking_date BETWEEN '$fromd' and '$todate' and sh.f_company=(select cu.f_cust_id from t_cust_details as cu where
					 cu.f_cust_id='$name' )  ";
					}
					
					
					
					elseif($fromd!="--" && $todate=="")
					{
					 $search=$search." where sh.f_booking_date>='$fromd'";
					}
					elseif($fromd!='--' && $todate!='--')
					{
					$search=$search."where sh.f_booking_date BETWEEN '$fromd' and '$todate'";
					}
					else if($name!=""&&$fromd!="--")
					{
				    $search=$search." where sh.f_company=(select cu.f_cust_id from t_cust_details as cu where cu.f_cust_id='$name') and sh.f_booking_date>='$fromd' ";
					}
					
					elseif( $fromd=="--" && $todate!="--" )
					{
					 $search=$search." where sh.f_booking_date<='$todate'";
					}
					
					else if($name!='--' && $todate!="--" )
					{
				    $search=$search." where sh.f_company=(select cu.f_cust_id from t_cust_details as cu where cu.f_cust_id='$name') and sh.f_booking_date<='$todate'";
					}
					
					 
					elseif($name!="")
					{
				    $search=$search." where sh.f_company=(select cu.f_cust_id from t_cust_details as cu where cu.f_cust_id='$name' )"; 
					}
					elseif($fromd=="--" && $todate=="--" && $name=="" && $ano=="")
					{ 
					$search=$search."where 1=2";
					}
					
					// $search;
					$search_qry=mysql_query($search);
					
					$_SESSION['qry22'] = $search;

					@$rw=mysql_num_rows($search_qry);
					/*if($rw>0)
					{*/
  					?>
                    <link href="stylesheet1.css" rel="stylesheet" type="text/css">
<table width="1000" border="0" align="center" cellpadding="0" cellspacing="0"  id="cashr">
<tr>
                        <td colspan="7" align="center" valign="top"><table width="900" border="0" cellspacing="0" cellpadding="0" style="border:1px solid #cccccc;">
                          <tr>
                            <td height="180" colspan="7" align="center" valign="middle" class="tttxp"><img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center"><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
	  </span> </td>
                          </tr>
                          <tr>
                            <td height="30" colspan="7" align="left" valign="middle" class="tttxp"><hr/></td>
                          </tr>
                          <tr>
                            <td width="74" height="30" align="center" valign="middle" class="formtxt">Sl.No</td>
                            <td width="133" height="30" align="center" valign="middle" class="formtxt">Awb No</td>
                            <td width="142" align="center" valign="middle" class="formtxt">company </td>
                            <td width="148" align="center" valign="middle" class="formtxt">Vendor Name</td>
                            <td width="148" align="center" valign="middle" class="formtxt">Charged Weight </td>
                            <td width="108" align="center" valign="middle" class="formtxt">Total</td>
                            <td align="center" valign="middle" class="formtxt">Tax Amount</td>
                            <!--<td width="91" height="30" align="left" valign="middle" class="tttxp">View</td>-->
                          </tr>
                          <?php
                        $yy=1;$ctotal=0;$ctax=0;
						while($rows=mysql_fetch_array($search_qry))
						{
						 $yyy=$yy++;
					    $awb=$rows['f_awb_no'];
						$tot=$rows['f_total'];					
						$stax=$rows['f_servicetaxam'];	
						$result2=mysql_query("select *from t_cust_details where f_cust_id='".$rows['f_company']."' ");
						$row2=mysql_fetch_array($result2);
						$comp=$row2['f_comp_name'];
						$chwt=$rows['f_charged_weight'];
						$vender=$rows['f_vendornam'];	
					    $s="select f_vendor from t_vendor_details where f_vendor_id='".$vender."'"; 
						$reg=mysql_query($s);
						$row=mysql_fetch_array($reg);
						$ven3=$row['f_vendor'];
						$xx=($tot/100) *$stax;
						$ctotal=$ctotal + $tot;
						$ctax=$xx + $ctax;
						 							
						 ?>
                          <tr>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $yyy;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $awb;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $comp;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ven3;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $chwt;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $tot;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $xx;?></td>
                            <?php /*?><td height="30" align="center" valign="middle"><a href="cash_report1.php?id=<?php echo $cid; ?>" class="gr" >View</a></td><?php */?>
                          </tr>
                          <?php 
			       /* $sl=$slno;*/
                        }// while
                        ?>
                        <tr><td colspan="9" align="center"><?php if($rw<1) { echo "No Records Found"; } ?></td></tr>
                        </table></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="top">&nbsp;</td>
                        <td colspan="2" align="center" valign="top">&nbsp;</td>
                      </tr>
                      <tr>
                        <td width="6%" height="30" align="center" valign="top">&nbsp;</td>
                        <td width="19%" align="center" valign="top">&nbsp;</td>
                        <td width="19%" align="center" valign="top">&nbsp;</td>
                        <td width="11%" align="center" valign="top">&nbsp;</td>
                        <td width="20%" align="right" valign="middle" class="formtxt">Grand Total =</td>
                        <td width="0%" align="center" valign="middle">&nbsp;</td>
                        <td width="25%" align="left" valign="middle" class="formtxt"><span class="tttxppp"><?php echo $ctotal;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle" class="formtxt">Grand Tax Amount =</td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle" class="formtxt"><span class="tttxppp"><?php echo $ctax;?></span></td>
                      </tr>
                      <!--<tr>
                        <td height="30" colspan="7" align="center" valign="top"><?php
                        /*}// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                       
                        }*/// if isset search
                        ?></td>
                      </tr>-->
</table>
</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle">
           <input type="submit" name="print" id="print2" value="Print" onClick="CallPrint();" />
           <input type="submit" name="back" id="back" value="Back" onClick="javascript: history.go(-1)" />
          <a href="tax_excel.php"> <input type="submit" name="rf" id="rf" value="Excel"></a>
        </td>
       </tr>      
     
            
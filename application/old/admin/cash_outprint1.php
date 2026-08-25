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
					$fromdate=$_REQUEST['fromdat'];
					$fromd = explode("-", $fromdate);
					$fromd=$fromd['2'].'-'.$fromd['1'].'-'.$fromd['0'];
					$tod=$_REQUEST['todat'];
					$toda = explode("-", $tod);
					$todate=$toda['2'].'-'.$toda['1'].'-'.$toda['0'];
					
					
					
				//$search = "select sh.*,cu.*,pay.* from t_ship_details AS sh LEFT JOIN t_cust_details AS cu ON cu.f_cust_id = sh.f_company LEFT JOIN t_payment AS pay ON pay.f_awbno=s.f_awb_no  where 1";
				
				$search = "select pa.* from t_payment AS pa ";
				   // $search = "select * from t_payment where 1";
					
					if($ano!='')
					{
					//echo "hai";
					$search=$search." where pa.f_awbno='$ano'";
					}
					
					elseif($fromd!="--" && $todate=="--")
					{
					
					$search=$search." where pa.f_paydat>='$fromd'";
					}
					elseif($todate!="--" && $fromd=="--")
					{
					
					$search=$search." where pa.f_paydat<='$todate'";
					}
					elseif($fromd!='--' && $todate!='--')
					{
					$search=$search." where pa.f_paydat BETWEEN '$fromd' and '$todate'";
					}
					
					elseif($fromd!='--' && $todate!='--' && $name!='')
					{
					$search=$search." where pa.f_paydat BETWEEN '$fromd' and '$todate' and pa.f_compname='$name'";
					}
					elseif($name!='')
					{
					     $search=$search." where pa.f_compname='$name'";
					}
					elseif($fromd=="" && $todate=="" && $name==""){  $search=$search." where 1=2";}
					
					// $search;
					$search_qry=mysql_query($search);
$_SESSION['qry7'] = $search;
					@$rw=mysql_num_rows($search_qry);
					/*if($rw>0)
					{*/
  					?>
                    <link href="stylesheet1.css" rel="stylesheet" type="text/css">
<table width="100%" border="0" align="center" cellpadding="0" cellspacing="0"  id="cashr">
                      <tr>
                        <td colspan="7" align="center" valign="top"><table width="98%" border="0" cellspacing="0" cellpadding="0" style="border:1px solid #cccccc;">
                          <tr>
                            <td height="180" colspan="10" align="center" valign="middle" class="tttxp"><img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center"><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
	  </span> </td>
                          </tr>
                          <tr>
                            <td height="30" colspan="11" align="left" valign="middle" class="tttxp"><hr/></td>
                          </tr>
                          <tr>
                            <td width="71" height="30" align="center" valign="middle" class="formtxt">Sl.No</td>
                            <td width="125" height="30" align="center" valign="middle" class="formtxt">Awb No</td>
                            <td width="136" align="center" valign="middle" class="formtxt">company </td>
                             <td width="136" align="center" valign="middle" class="formtxt">Shipper Name </td>
                             <td width="136" align="center" valign="middle" class="formtxt">Destination </td>
                            <td width="141" align="center" valign="middle" class="formtxt">Paymode</td>
                            <td width="128" align="center" valign="middle" class="formtxt">Total </td>
                            <td width="111" align="center" valign="middle" class="formtxt">Cheque</td>
                            <td width="151" align="center" valign="middle" class="formtxt">Received Amount</td>
                            <td width="119" align="center" valign="middle" class="formtxt"><span class="formtxt">Balance </span></td>
                            <td width="119" height="30" align="center" valign="middle" class="formtxt"><span class="formtxt">Excess </span></td>
                            <td width="120" height="30" align="center" valign="middle" class="formtxt">Paid date</td>
                            <!--<td width="91" height="30" align="left" valign="middle" class="tttxp">View</td>-->
                          </tr>
                          <?php
                        $yy=1;$cre=0;$ctot=0;$cbal=0;$cext=0;
						while($rows=mysql_fetch_array($search_qry))
						{
						 $yyy=$yy++;
					    $awb=$rows['f_awbno'];
						$pay=$rows['f_paymode'];					
						$cheno=$rows['f_cheno'];								
						$payable=$rows['f_payable'];
						$balanc=$rows['f_balance'];
						$extra=$rows['f_extra'];								
						$dd=$rows['f_paydat'];
						$price=$rows['f_orgamount'];
						$company=$rows['f_compname'];
						$sql="select * from t_cust_details where f_cust_id='$company'";
						$result=mysql_query($sql);
						while($row=mysql_fetch_array($result))
						{
						$compa=$row['f_comp_name'];
						}
						
						$sql1="select * from t_ship_details where f_awb_no='$awb'";
						$result1=mysql_query($sql1);
						$row1=mysql_fetch_array($result1);
						$shiname=$row1['f_shipper_name'];
						$des=$row1['f_destination'];
						$sel="select * from t_country where f_counid='$des'";
						$que=mysql_query($sel);
						$r1=mysql_fetch_array($que);
						$ctot=$ctot+$price;
						$cre=$cre+$payable;
						$cbal=$cbal+$balanc;
						$cext=$cext+$extra;
						                    
                    ?>
                          <tr>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $yyy;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $awb;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $compa;?></td>
                             <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $shiname;?></td>
                             <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $r1['f_country'];?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $pay;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $price;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $cheno;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $payable;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $balanc;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $extra;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $dd;?></td>
                            <?php /*?><td height="30" align="center" valign="middle"><a href="cash_report1.php?id=<?php echo $cid; ?>" class="gr" >View</a></td><?php */?>
                          </tr>
                          <?php 
			       /* $sl=$slno;*/
                        }// while
                        ?>
                         <tr><td colspan="12" align="center"><?php if($rw<1) { echo "No Records Found"; } ?></td></tr>
                        </table></td>
                      </tr>
                      <tr>
                        <td height="30" colspan="7" align="center" valign="top">&nbsp;</td>
                      </tr>
                      <tr>
                        <td width="2%" height="30" align="center" valign="top">&nbsp;</td>
                        <td width="5%" align="center" valign="top">&nbsp;</td>
                        <td width="5%" align="center" valign="top">&nbsp;</td>
                        <td width="5%" align="center" valign="top">&nbsp;</td>
                        <td width="69%" align="right" valign="middle"><span class="formtxt">Grand Total =</span></td>
                        <td width="0%" align="center" valign="middle">&nbsp;</td>
                        <td width="14%" align="left" valign="middle"><span class="tttxppp"><?php echo $ctot;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle"><span class="formtxt">Grand Received Amount =</span></td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle"><span class="tttxppp"><?php echo $cre;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle"><span class="formtxt">Grand Balance =</span></td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle"><span class="tttxppp"><?php echo $cbal;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle"><span class="formtxt">Grand Excess =</span></td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle"><span class="tttxppp"><?php echo $cext;?></span>                          <?php
                        /*}// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                       
                        }*/// if isset searchs
                        ?></td>
  </tr>
                    </table>
</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle"><input type="submit" name="print" id="print2" value="Print" onClick="CallPrint();" />
           <input type="submit" name="back" id="back" value="Back" onClick="javascript: history.go(-1)" /><a href="cashout_excel.php"><input type="submit" name="sd" id="sd" value="Excel"/></a></td>
       </tr>      
     
            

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
					 $name=$_REQUEST['ven'];					
					 $fromdate=$_REQUEST['fromdatven'];
					$fromd = implode('-', array_reverse(explode('-', $fromdate)));
					 $tod=$_REQUEST['todatven'];
					$todate=implode('-', array_reverse(explode('-', $tod)));
				
				
				    $search = "select pa.*,ve.* from t_vendor_pay AS ve LEFT JOIN t_pay_venname AS pa ON pa.f_vid=ve.f_venname where ve.f_vpid!=''";
					
					if($fromd!="" && $todate=="")
					{
					 $search=$search." and ve.f_padate>='$fromd'";
					}
					elseif($fromd!='' && $todate!='' && $name!='')
					{
					$search=$search."and ve.f_padate BETWEEN '$fromd' and '$todate' and ve.f_venname='$name' ";
					}
					elseif($todate!="" && $name!="")
					{
					
					echo $search=$search."and ve.f_padate<='$todate' and ve.f_venname='$name' ";
					}
					elseif($fromd=="" && $todate!='')
					{
					$search=$search."and ve.f_padate<='$todate'";
					}
					
					if($fromd!="" && $name!="")
					{
					$search=$search." and ve.f_padate>='$fromd' and ve.f_venname='$name'";
					}
					
					
					elseif($fromd!='' && $todate!='')
					{
					$search=$search."and ve.f_padate BETWEEN '$fromd' and '$todate'";
					}
					
					
					
					elseif($name!='')
					{
					     $search=$search." and ve.f_venname='$name'";
					}
					elseif($fromd=="" && $todate=="" && $name==""){  $search=$search."and 1=2";}
					
					//echo $search;
					$search_qry=mysql_query($search);
@session_start();					
					$_SESSION['qry9'] = $search;
					@$rw=mysql_num_rows($search_qry);
					/*if($rw>0)
					{*/
  					?>
                    <link href="stylesheet1.css" rel="stylesheet" type="text/css">
<table width="100%" border="0" align="center" cellpadding="0" cellspacing="0"  id="cashr">
                      <tr>
                        <td colspan="7" align="center" valign="top"><table width="98%" border="0" cellspacing="0" cellpadding="0" style="border:1px solid #cccccc;">
                          <tr>
                            <td height="180" colspan="9" align="center" valign="middle" class="tttxp"><img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center"><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
	  </span> </td>
                          </tr>
                          <tr>
                            <td height="30" colspan="9" align="left" valign="middle" class="tttxp"><hr/></td>
                          </tr>
                          <tr>
                            <td width="71" height="30" align="center" valign="middle" class="formtxt">Sl.No</td>
                            <td width="127" height="30" align="center" valign="middle" class="formtxt">Invoice No</td>
                            <td width="108" align="center" valign="middle" class="formtxt">Vendor</td>
                            <td width="85" align="center" valign="middle" class="formtxt">Invoice amount </td>
                            <td width="87" align="center" valign="middle" class="formtxt">Cheque</td>
                            <td width="137" align="center" valign="middle" class="formtxt">Paid Amount</td>
                            <td width="117" align="center" valign="middle" class="formtxt"><span class="formtxt">Balance </span></td>
                            <td width="133" height="30" align="center" valign="middle" class="formtxt"><span class="formtxt">Excess</span></td>
                            <td width="129" height="30" align="center" valign="middle" class="formtxt">Paid  date</td>
                            <!--<td width="91" height="30" align="left" valign="middle" class="tttxp">View</td>-->
                          </tr>
                          <?php
                        $yy=1;$ctot=0;$cpaid=0;
						while($rows=mysql_fetch_array($search_qry))
						{
						
						$yyy=$yy++;
					    $awb=$rows['f_invno'];
						$cheno=$rows['f_cheno'];								
						$payable=$rows['f_paidamoun'];
						$balanc=$rows['f_balamount'];
						$extra=$rows['f_extamo'];								
						$dd=$rows['f_padate'];
						$price=$rows['f_tamount'];
						$compa=$rows['f_ven_name'];
						 $ctot=$ctot+$price;
						 $cpaid=$cpaid+$payable;
						
						                    
                    ?>
                          <tr>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $yyy;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $awb;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $compa;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $price;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $cheno;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $payable;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $balanc;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $extra;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $dd;?></td>
                         </tr>
                          <?php 
			       
                        }// while
                        ?>
                          <tr><td colspan="9" align="center"><?php if($rw<1) { echo "No Records Found"; } ?></td></tr>
                        </table></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top" class="formtxt">&nbsp;</td>
                        <td align="left" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td colspan="2" align="center" valign="top">&nbsp;</td>
                      </tr>
                      <tr>
                        <td width="5%" height="30" align="center" valign="top">&nbsp;</td>
                        <td width="16%" align="center" valign="top">&nbsp;</td>
                        <td width="18%" align="center" valign="top" class="formtxt">&nbsp;</td>
                        <td width="26%" align="left" valign="top">&nbsp;</td>
                        <td width="10%" align="right" valign="top"><span class="formtxt">Invoice Total =</span></td>
                        <td width="4%" align="center" valign="top"><?php echo $ctot;?></td>
                        <td width="21%" align="left" valign="top">&nbsp;</td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top" class="formtxt">&nbsp;</td>
                        <td align="left" valign="top">&nbsp;</td>
                        <td align="right" valign="top"><span class="formtxt">Paid Amount =</span></td>
                        <td align="center" valign="top"><?php echo $cpaid;?></td>
                        <td align="left" valign="top">&nbsp;</td>
  </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top" class="formtxt">&nbsp;</td>
                        <td align="left" valign="top">&nbsp;</td>
                        <?php $cbal=$ctot - $cpaid;?>
                        <td align="right" valign="top"><span class="formtxt">Balance Amount =</span></td>
                        <td align="center" valign="top"><?php echo $cbal;?></td>
                        <td align="left" valign="top">
						<?php
						
                        /*}// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                       
                        }*/// if isset search
                        ?></td>
                      </tr>
                    </table>
</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle"><input type="submit" name="print" id="print2" value="Print" onclick="CallPrint();" />
           <input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" /><a href="ven_excel.php"><input type="submit" name="wer" id="wer" value="Excel" />
           </a></td>
       </tr>      
     
            
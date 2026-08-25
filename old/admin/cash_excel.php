<?php
@session_start();
@header('Content-Type: application/vnd.ms-excel; charset=iso-8859-1');
@header("Content-Disposition: attachment; filename=\"EmployeeReport.xls\"");
$search = $_SESSION['qry'];
?>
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
			
				//$search = "select sh.*,cu.*,pay.* from t_ship_details AS sh LEFT JOIN t_cust_details AS cu ON cu.f_cust_id = sh.f_company LEFT JOIN t_payment AS pay ON pay.f_awbno=s.f_awb_no  where 1";
				
				
					$search_qry=mysql_query($search);

					@$rw=mysql_num_rows($search_qry);
					if($rw>0)
					{
  					?>
                    <link href="stylesheet1.css" rel="stylesheet" type="text/css">
<table width="100%" border="0" align="center" cellpadding="0" cellspacing="0"  id="cashr">
                      <tr>
                        <td colspan="7" align="center" valign="top"><table width="98%" border="0" cellspacing="0" cellpadding="0" style="border:1px solid #cccccc;">
                          <tr>
                            <td height="180" colspan="10" align="center" valign="middle" class="tttxp"><!--<img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center">--><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
	  </span> </td>
                          </tr>
                          <tr>
                            <td height="30" colspan="10" align="left" valign="middle" class="tttxp"><hr/></td>
                          </tr>
                          <tr>
                            <td width="74" height="30" align="center" valign="middle" class="formtxt">Sl.No</td>
                            <td width="133" height="30" align="center" valign="middle" class="formtxt">Awb No</td>
                            <td width="142" align="center" valign="middle" class="formtxt">company </td>
                            <td width="148" align="center" valign="middle" class="formtxt">Paymode</td>
                            <td width="148" align="center" valign="middle" class="formtxt">Total </td>
                            <td width="108" align="center" valign="middle" class="formtxt">Cheque</td>
                            <td width="142" align="center" valign="middle" class="formtxt">Received Amount</td>
                            <td width="124" align="center" valign="middle" class="formtxt"><span class="formtxt">Balance </span></td>
                            <td width="141" height="30" align="center" valign="middle" class="formtxt"><span class="formtxt">Excess</span></td>
                            <td width="129" height="30" align="center" valign="middle" class="formtxt">Received  date</td>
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
						$compa=$rows['f_comp_name'];
						$ctot=$ctot+$price;
						$cre=$cre+$payable;
						$cbal=$cbal+$balanc;
						$cext=$cext+$extra;
						                    
                    ?>
                          <tr>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $yyy;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $awb;?></td>
                            <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $compa;?></td>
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
                        <td width="16%" align="center" valign="top">&nbsp;</td>
                        <td width="15%" align="right" valign="middle" class="formtxt">Grand Total =</td>
                        <td width="0%" align="center" valign="middle">&nbsp;</td>
                        <td width="25%" align="left" valign="middle" class="formtxt"><span class="tttxppp"><?php echo $ctot;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle" class="formtxt">Grand Received Amount =</td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle" class="formtxt"><span class="tttxppp"><?php echo $cre;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle" class="formtxt">Grand Balance =</td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle" class="formtxt"><span class="tttxppp"><?php echo $cbal;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="center" valign="top">&nbsp;</td>
                        <td align="right" valign="middle" class="formtxt">Grand Excess =</td>
                        <td align="center" valign="middle">&nbsp;</td>
                        <td align="left" valign="middle" class="formtxt"><span class="tttxppp"><?php echo $cext;?></span></td>
                      </tr>
                      <tr>
                        <td height="30" colspan="7" align="center" valign="top"><?php
                        }// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                       
                        }// if isset search
                        ?></td>
                      </tr>
</table>
</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle">
           <input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" /> <input type="submit" name="e" id="e" value="Excel"  /></td>
       </tr>      
     
            
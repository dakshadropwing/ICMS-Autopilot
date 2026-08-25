<?php 
include("session_making.php");
include("../connection.php");
$qry="select * from t_idgen where f_name='t_inid'";
$qr=mysql_query($qry);
$res=mysql_fetch_array($qr);
$gid=$res['f_id'];
?>


<link href="stylesheet1.css" rel="stylesheet" type="text/css">
<link href="stylesheet.css" rel="stylesheet" type="text/css">
<script type="text/javascript">
function typch()
{
   ty = document.getElementById("typ").value;
   document.getElementById("typeh").value=ty;

}

function typcha()
{
   tyh = document.getElementById("typeh").value;
 document.getElementById("typ").value=tyh;

}
</script>
<body onLoad="typcha();" >
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top">
    <table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Invoice Generation</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td height="484" align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F6FAFD">
       <br/>
        <table width="100%" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="right" valign="top">&nbsp;</td>
    <td align="right" valign="top"><a href="invoice_search.php"><img src="images/new_ico/search.gif" alt="search" width="25" height="20" border="0"></a></td>
  </tr>
</table>

        
        <br />
        <table width="244" border="0" cellspacing="0" cellpadding="0">
        <form id="form1" name="form1" method="post">
          <tr>
            <td height="30" align="left" valign="middle"><span class="formtxt">Company Name</span></td>
            <td height="30" align="left" valign="middle">
            <select name="cname" id="cname" >
              <option value="0" selected="selected">-[select]-</option>
					<?php
							$qry="select * from t_cust_details";
							$sql=mysql_query($qry);
							while($rows=mysql_fetch_array($sql))
							{
							$name=$rows['f_comp_name'];
							$id=$rows['f_cust_id'];
							
                    ?>
                    <option value="<?php echo $rows['f_cust_id'];?>" <?php echo ($rows['f_cust_id']==$_POST['cname'])?'selected':'';?>><?php echo $name; ?></option>
                    <?php }?>
            </select></td>
          </tr>
          <tr>
            <td height="30" align="left" valign="middle" class="formtxt">Type</td>
            <td height="30" align="left" valign="middle">
            <select name="typ" id="typ" onChange="typch();">
              <option value="" selected>-[select]-</option>
              <option value="Cash">Cash</option>
              <option value="Credit">Credit</option>
            </select>
              <label>
              <input name="typeh" type="hidden" id="typeh" size="6" value="<?php echo $_POST['typ']; ?>">
              </label></td>
          </tr>
          <tr><td colspan="2" align="center" valign="middle">
          <input type="submit" name="show" id="show" value="show" />
          </td></tr>
         </form>
        </table>
       
          
<?php
								
								
							     if(isset($_REQUEST['show']))
								{ 
								  $idd=$_POST['cname'];
								 $typ=$_POST['typ'];
								 $qry = "select sh.*,cu.*,con.* from t_ship_details AS sh LEFT JOIN t_cust_details AS cu ON cu.f_cust_id =sh.f_company LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where f_company='$idd' and f_paytype='$typ' And f_inno=''";
								$qr=mysql_query($qry);
								$rw=mysql_num_rows($qr);
				if($rw>0){				
								$res=mysql_fetch_array($qr);							
								$comp=$res['f_comp_name'];
								$cusna=$res['f_cust_name'];
								$addr=$res['f_address'];								
								$inn=$res['f_invno'];
								$indat=$res['f_indate'];
						?>
                      <br />
                    </p>
                    <table width="70%" align="center">
                    <form id="form2" name="form1" method="post" action="invoice_print.php">
                    <tr><td>
                    <table width="651" height="164" border="0" id="print" align="center" cellpadding="0" cellspacing="0">                    
                         <tr>
                           <td width="336" height="164" align="left" valign="middle"><table width="86%" height="123" border="0" cellpadding="0" cellspacing="0">
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Company Name</td>
                               <td align="left" valign="middle" class="formtxt">:</td>
                               <td height="30" align="left" valign="middle" class="tttxl">
                               <input type="hidden" name="cmpname" value="<?php echo $comp;?>"><?php echo $comp;?></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Customer Name</td>
                               <td height="30" align="left" valign="middle" class="formtxt">:</td>
                               <td height="30" align="left" valign="middle" class="tttxl">
                                 <label></label>
                           
                                 <label>
                                 <input type="hidden" name="cid" id="cid" value="<?php echo $idd; ?>" />
                                  <input type="hidden" name="tid" id="tid" value="<?php echo $typ; ?>" />
								 <input type="hidden" name="cusname" id="cusname" value="<?php echo $cusna;?>"><?php echo $cusna;?></label></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Address</td>
                               <td height="30" align="left" valign="middle" class="formtxt">:</td>
                               <td height="30" align="left" valign="middle" class="tttxl">
                               <input type="hidden" name="addre" id="addre" value="<?php echo $addr;?>"><?php echo $addr; ?></td>
                             </tr>
                           </table></td>
                           <td width="315" align="right" valign="middle">&nbsp;</td>
                      </tr>
              </table>
             
              <br />
              
			  	        
        <table width="800" height="100" border="0" align="center" cellpadding="0" cellspacing="0">

<tr>
                  <td width="5%" height="30" align="center" valign="middle" class="formtxt">SL.No</td>
                  <td width="13%" height="30" align="center" valign="middle" class="formtxt">Booking Date</td>
                  <td width="11%" height="30" align="center" valign="middle" class="formtxt">Awb</td>
                  <td width="9%" height="30" align="center" valign="middle" class="formtxt">Weight</td>
                  <td width="11%" height="30" align="center" valign="middle" class="formtxt">Origin</td>
                  <td width="15%" height="30" align="center" valign="middle" class="formtxt">Destination</td>
                  <td width="9%" align="center" valign="middle" class="formtxt">Amount</td>
                  <td width="12%" align="center" valign="middle" class="formtxt">Fuel Charge</td>
                  <td width="15%" height="30" align="center" valign="middle" class="formtxt">Tot Amount</td>
                </tr>
                        <?php                                
							$qr1=mysql_query($qry);
							$rws = mysql_num_rows($qr1);
							$i=1;$du=0;$ot=0;$dis=0;$ttot=0;$gtot=0;$ftot=0;
						while($res1=mysql_fetch_array($qr1))
						{ 
								$bdat=$res1['f_booking_date'];
								$awb=$res1['f_awb_no'];
								$dest=$res1['f_destination'];
								$chweit=$res1['f_charged_weight'];
								$totalamt=$res1['f_charge'];
														
								$fc=$res1['f_fuelcharge'];
								$ori=$res1['f_origin'];	
								$axxno=$res1['f_awb_no'];
								$ra=$res1['f_rateby'];
								$tax=$res1['f_servicetaxam'];
								
								$duty=$res1['f_duty'];
								$other=$res1['f_other_charges'];
								$disc=$res1['f_discount'];
								
								$ttot=$totalamt+($totalamt*$fc/100);
								
								
								$du=$du+$duty;
								$ot=$ot+$other;
								$dis=$dis+$disc;
								$gtot=$gtot+$ttot;
								$ftot=round($gtot+$ot+$du-$dis);
						?>
                          <input type="hidden" name="ttid" id="ttid" value="<?php echo $ttot; ?>" />
                         <input type="hidden" name="did" id="did" value="<?php echo $du; ?>" />
                         <input type="hidden" name="oid" id="oid" value="<?php echo $ot; ?>" />
                         <input type="hidden" name="diid" id="diid" value="<?php echo $dis; ?>" />
                         <input type="hidden" name="gid" id="gid" value="<?php echo $gtot; ?>" />
                         <input type="hidden" name="fid" id="fid" value="<?php echo $ftot; ?>" />
                          <tr>
                         
                            <td height="30" align="center" valign="middle" class="tttxc"><?php echo $i; ?></td>
                            <td align="center" valign="middle" class="tttxc"><?php echo $bdat; ?></td>                            
                            <td height="30" align="center" valign="middle" class="tttxc"><?php echo $awb; ?></td>
                            <td height="30" align="center" valign="middle" class="tttxc"><?php echo $chweit; ?></td>
                            <td height="30" align="center" valign="middle" class="tttxc"><?php echo $ori; ?></td>
                                                   <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
                            <td height="30" align="center" valign="middle" class="tttxc"><?php echo $sr; ?></td>
                            <td align="center" valign="middle" class="tttxc"><?php echo $totalamt;?></td>
                            <td align="center" valign="middle" class="tttxc"><?php echo $fc;?></td>
                            <td height="30" align="center" valign="middle" class="tttxc"><?php echo round($ttot); ?></td>                            
                            <input type="hidden" name="tot_<?php echo $i; ?>" id="tot_<?php echo $i; ?>" value="<?php echo $totalamt; ?>">                           
                            <input type="hidden" name="ano_<?php echo $i; ?>" id="ano_<?php echo $i; ?>" value="<?php echo $axxno; ?>">
                             <input type="hidden" name="taxx" id="taxx" value="<?php echo $tax; ?>">
                </tr>
                <?php  
				$i++;
				} 
				?>
             
                <input type="hidden" name="norws" id="norws" value="<?php echo $rws; ?>">
                
                
              </table>
              
              
              <br />
              <table width="729" border="0" align="right" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="121" height="30" align="left" valign="middle">&nbsp;</td>
                  <td width="81" align="left" valign="middle" class="tttxl"><label></label></td>
                  <td width="246" align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td width="114" align="left" valign="middle" class="formtxt">Total</td>
                  <td width="11" align="left" valign="middle" class="formtxt">:</td>
                  <td width="156" align="left" valign="middle" class="tttxl"><?php echo $gtot;?></td>
                </tr>
                <tr>
                  <td height="30" align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="formtxt">Discount</td>
                  <td align="left" valign="middle" class="formtxt">:</td>
                  <td align="left" valign="middle" class="tttxl"><?php echo $dis; ?></td>
                </tr>
                <tr>
                  <td height="30" align="left" valign="middle"></td>
                  <td align="left" valign="middle" class="tttxl"></td>
                  <td align="left" valign="middle" class="tttxl"></td>
                  <td align="left" valign="middle" class="formtxt">Duty</td>
                  <td align="left" valign="middle" class="formtxt">:</td>
                  <td align="left" valign="middle" class="tttxl"><?php echo $du; ?></td>
                </tr>
                <tr>
                  <td height="30" align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="formtxt">Other Charge</td>
                  <td align="left" valign="middle" class="formtxt">:</td>
                  <td align="left" valign="middle" class="tttxl"><?php echo $ot; ?></td>
                </tr>
                <tr>
                  <td height="30" align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="formtxt">Grand Total</td>
                  <td align="left" valign="middle" class="formtxt">:</td>
                  <td align="left" valign="middle" class="tttxl"><?php echo round($ftot); ?></td>
                </tr>
                <?php 
							$selecttax="select * from t_tax_details";
							$taxqry = mysql_query($selecttax);
							$taxfetch = mysql_fetch_array($taxqry);
							$sertax=$taxfetch['f_percent'];
							
							$servicetax=($ftot*($sertax/100));
							$gt=round($servicetax+$ftot);
                    ?>   
                    <input type="hidden" name="ser" id="ser" value="<?php echo $gt; ?>">
                <tr>
                  <td height="30" align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="formtxt">Service Tax</td>
                  <td align="left" valign="middle" class="formtxt">:</td>
                  <td align="left" valign="middle" class="tttxl"><?php echo $sertax;?></td>
                </tr>
                
                <tr>
                  <td height="30" align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="formtxt">Total</td>
                  <td align="left" valign="middle" class="formtxt">:</td>
                  <?php

// include class
include("Numbers/Words.php");

// create object
$nw = new Numbers_Words();

// convert to string


?>
                  <td align="left" valign="middle" class="tttxl"><?php echo $gt;?></td>
                </tr>
					
                <tr>
                  <td height="30" align="right" valign="middle">&nbsp;</td>
                  <td height="30" align="right" valign="middle">&nbsp;</td>
                  <td height="30" align="right" valign="middle">&nbsp;</td>
                  <td height="30" colspan="3" align="left" valign="middle"><strong><font color="#FF0000" size="3"><?php echo $nw->toWords($gt);?></font></strong></td>
                  </tr>
                <tr>
                  <td height="30" align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl"><input type="submit" name="gen_submit" id="gen_submit" value="Generate" /></td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                  <td align="left" valign="middle" class="tttxl">&nbsp;</td>
                </tr>
              </table>

              
               </td></tr></form></table>
              <?php
			    } 
			    else
			  	{
				     $msg = "* No AWB are found for ungenerated Invoice NO";
				}
				?>
                <br/>
                <?php
				}
				//echo $result1;
				?>
                <br />
              
        <font color="#FF0000" size="2"><strong> <?php echo $msg; ?></strong></font>
        
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
